begin;

alter table public.training_templates
  drop constraint training_templates_kind_check,
  add constraint training_templates_kind_check
    check (kind in ('male-group', 'female-group', 'mixed-group'));

alter table public.training_sessions
  drop constraint training_sessions_kind_check,
  drop constraint training_sessions_origin,
  add constraint training_sessions_kind_check
    check (kind in ('male-group', 'female-group', 'mixed-group', 'individual')),
  add constraint training_sessions_origin check (
    (template_id is null and kind = 'individual' and capacity = 1)
    or (template_id is not null and kind in ('male-group', 'female-group', 'mixed-group'))
  );

commit;
