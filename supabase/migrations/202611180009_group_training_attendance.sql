begin;

alter table public.training_group_members
  add column attended boolean not null default true;

grant update (attended) on public.training_group_members to authenticated;

create policy "Active administrators can update group attendance"
on public.training_group_members for update to authenticated
using (exists (
  select 1 from public.trainer_profiles
  where id = (select auth.uid()) and is_active and role = 'admin'
));

commit;
