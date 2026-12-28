begin;

alter table public.training_sessions
  add column client_id uuid references public.clients(id) on delete set null,
  add constraint training_sessions_individual_member
    check (client_id is null or kind = 'individual');

create index training_sessions_client_idx
  on public.training_sessions (client_id) where client_id is not null;

commit;
