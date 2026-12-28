begin;

do $$
begin
  if not exists (select 1 from public.trainer_profiles where role = 'admin' and is_active) then
    raise exception 'Za unos testnih članarina potreban je aktivan administrator.';
  end if;
end;
$$;

with administrator as (
  select id
  from public.trainer_profiles
  where role = 'admin' and is_active
  order by (lower(split_part(trim(full_name), ' ', 1)) = 'domagoj') desc, id
  limit 1
), demo as (
  select md5('fit-studio-dv-sep-oct-demo-50-v1:' || n)::uuid as id,
    (array['Nera','Veljko','Maša','Marino','Lina','Leon','Karla','Dino','Nika','Šimun',
           'Iris','Vedran','Helena','Juraj','Tara','Toni','Dora','Mihael','Paula','Fran',
           'Anja','Nikola','Ines','Marin','Vera','Vito','Marija','Jure','Nela','Patrik'])[(n - 1) % 30 + 1] as first_name,
    (array['Matijević','Kralj','Lončar','Šarić','Križan','Erceg','Janković','Vidak','Katalinić','Šimić'])[((n - 1) + (n - 1) / 30) % 10 + 1] as last_name,
    case when n % 2 = 1 then 'female' else 'male' end as gender,
    '0000050' || lpad(n::text, 3, '0') as phone,
    case when n <= 20 then date '2026-09-01' + ((n - 1) * 29 / 19)
      else date '2026-10-01' + n - 21 end as enrolled_on,
    (array['weekly_2','weekly_3','weekly_4','individual','drop_in'])[(n - 1) % 5 + 1] as plan,
    n in (3, 16, 33, 46) as is_free
  from generate_series(1, 50) as n
), created as (
  insert into public.clients (id, first_name, last_name, gender, phone, notes, is_active, enrolled_on)
  select id, first_name, last_name, gender, phone, 'TEST – upis rujan ili listopad 2026.', true, enrolled_on
  from demo
  on conflict (id) do nothing
  returning id
), memberships as (
  insert into public.client_memberships (client_id, plan, effective_on, is_free, note, recorded_by)
  select d.id, d.plan, d.enrolled_on, d.is_free, 'TEST – upis rujan ili listopad 2026.', a.id
  from demo as d join created as c using (id)
  cross join administrator as a
  returning client_id, effective_on
)
select count(*) filter (where effective_on < date '2026-10-01') as dodani_rujan,
  count(*) filter (where effective_on >= date '2026-10-01') as dodani_listopad
from memberships;

commit;
