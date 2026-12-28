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
  select md5('fit-studio-dv-extra-demo-20-v1:' || n)::uuid as id,
    (array['Mia','Sara','Nina','Lea','Hana','Marta','Klara','Tena','Lana','Una',
           'Andrej','David','Roko','Tin','Jakov','Karlo','Lovro','Borna','Teo','Bruno'])[n] as first_name,
    (array['Radić','Kovač','Perić','Marić','Vidović','Barišić','Klarić','Jurić','Blažević','Vuković'])[(n - 1) % 10 + 1] as last_name,
    case when n <= 10 then 'female' else 'male' end as gender,
    '0000020' || lpad(n::text, 3, '0') as phone,
    (now() at time zone 'Europe/Zagreb')::date as enrolled_on,
    (array['weekly_2','weekly_3','weekly_4','individual','drop_in'])[(n - 1) % 5 + 1] as plan,
    n in (3, 16) as is_free
  from generate_series(1, 20) as n
), created as (
  insert into public.clients (id, first_name, last_name, gender, phone, notes, is_active, enrolled_on)
  select id, first_name, last_name, gender, phone, 'TEST – dodatni član.', true, enrolled_on
  from demo
  on conflict (id) do nothing
  returning id
), memberships as (
  insert into public.client_memberships (client_id, plan, effective_on, is_free, note, recorded_by)
  select d.id, d.plan, d.enrolled_on, d.is_free, 'TEST – dodatni član.', a.id
  from demo as d join created as c using (id)
  cross join administrator as a
  returning client_id
)
select count(*) as dodani_clanovi from memberships;

commit;
