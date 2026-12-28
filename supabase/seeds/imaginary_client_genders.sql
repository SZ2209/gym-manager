-- Run after imaginary_clients.sql and the male group eligibility migration.
update public.clients as client
set gender = case when seed.position <= 30 then 'female' else 'male' end
from generate_series(1, 50) as seed(position)
where client.id = md5('gym-manager-fictional-client-v1-' || seed.position)::uuid
  and client.notes = 'TEST – izmišljeni klijent.'
  and client.gender is null;
