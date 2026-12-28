begin;

with given_names(first_name, gender, position) as (
  values
    ('Ana', 'female', 1), ('Ema', 'female', 2), ('Iva', 'female', 3),
    ('Lucija', 'female', 4), ('Petra', 'female', 5),
    ('Ivan', 'male', 6), ('Luka', 'male', 7), ('Marko', 'male', 8),
    ('Matej', 'male', 9), ('Niko', 'male', 10)
),
fixtures as (
  select given.first_name, family.last_name, given.gender,
    (given.position - 1) * 10 + family.position as fixture_number
  from given_names as given
  cross join unnest(array[
    'Babić', 'Božić', 'Grgić', 'Horvat', 'Jelić',
    'Knežević', 'Novak', 'Pavlović', 'Tomić', 'Zorić'
  ]) with ordinality as family(last_name, position)
),
added as (
  insert into public.clients (id, first_name, last_name, phone, notes, is_active, gender)
  select md5('fit-studio-dv-test-100-v1:' || fixture_number)::uuid, first_name, last_name,
    '0000010' || lpad(fixture_number::text, 3, '0'), 'TEST – izmišljeni klijent.', true, gender
  from fixtures
  on conflict (id) do nothing
  returning id
)
select count(*) as dodano_testnih_klijenata from added;

commit;
