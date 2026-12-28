begin;

with removed as (
  delete from public.training_sessions
  where kind = 'individual' and template_id is null
  returning id
)
select count(*) as uklonjeno_individualnih_termina from removed;

commit;
