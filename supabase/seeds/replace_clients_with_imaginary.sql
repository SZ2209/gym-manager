-- Run after the migration that adds public.clients.gender.
-- Replaces all clients. Existing individual and group bookings lose their client links.
begin;

lock table public.clients in share row exclusive mode;
delete from public.clients;

with given_names(first_name, gender, position) as (
  values
    ('Ema', 'female', 1),
    ('Lucija', 'female', 2),
    ('Petra', 'female', 3),
    ('Luka', 'male', 4),
    ('Matej', 'male', 5)
),
fictional_clients as (
  select given.first_name, given.gender, family.last_name,
    (given.position - 1) * 10 + family.position as row_number
  from given_names as given
  cross join unnest(array[
    'Babić', 'Božić', 'Grgić', 'Horvat', 'Jelić',
    'Knežević', 'Novak', 'Pavlović', 'Tomić', 'Zorić'
  ]) with ordinality as family(last_name, position)
)
insert into public.clients (id, first_name, last_name, phone, notes, is_active, gender)
select
  md5('gym-manager-fictional-client-v2-' || row_number)::uuid,
  first_name,
  last_name,
  '00000000' || lpad(row_number::text, 2, '0'),
  'TEST – izmišljeni klijent.',
  true,
  gender
from fictional_clients;

commit;
