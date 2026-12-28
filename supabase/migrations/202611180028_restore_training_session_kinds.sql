begin;

alter table public.training_sessions
  drop constraint if exists training_sessions_kind_check,
  add constraint training_sessions_kind_check
    check (kind in ('male-group', 'female-group', 'mixed-group', 'individual'));

commit;
