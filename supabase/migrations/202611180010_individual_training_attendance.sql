begin;

alter table public.training_sessions
  add column attended boolean not null default true;

create function public.reset_individual_training_attendance()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.attended := true;
  return new;
end;
$$;

create trigger reset_individual_training_attendance
before update of client_id on public.training_sessions
for each row
when (new.kind = 'individual' and old.client_id is distinct from new.client_id)
execute function public.reset_individual_training_attendance();

commit;
