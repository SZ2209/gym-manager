begin;

with fictional_clients as (
  select
    given.first_name,
    family.last_name,
    (given.position - 1) * 10 + family.position as row_number
  from unnest(array['Ana', 'Lana', 'Mia', 'Ivan', 'Marko'])
    with ordinality as given(first_name, position)
  cross join unnest(array[
    'Cvjetković', 'Dujmović', 'Galić', 'Jurišić', 'Kovačević',
    'Marić', 'Pavičić', 'Perić', 'Šimić', 'Vuković'
  ]) with ordinality as family(last_name, position)
)
insert into public.clients (id, first_name, last_name, phone, notes, is_active)
select
  md5('gym-manager-fictional-client-v1-' || row_number)::uuid,
  first_name,
  last_name,
  '00000000' || lpad(row_number::text, 2, '0'),
  'TEST – izmišljeni klijent.',
  true
from fictional_clients
on conflict (id) do nothing;

commit;
