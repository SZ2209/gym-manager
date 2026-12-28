begin;

grant delete on public.training_group_members to authenticated;

create policy "Active administrators can remove group members"
on public.training_group_members for delete to authenticated
using (exists (
  select 1 from public.trainer_profiles
  where id = (select auth.uid()) and is_active and role = 'admin'
));

commit;
