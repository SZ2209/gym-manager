begin;

alter table public.client_portal_accounts alter column must_change_password set default false;
update public.client_portal_accounts set must_change_password = false where must_change_password;

create function public.prevent_portal_password_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.client_portal_accounts where auth_user_id = old.id
  ) then
    raise exception 'Portal account passwords are managed during account creation' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger prevent_portal_password_change
before update of encrypted_password on auth.users
for each row when (old.encrypted_password is distinct from new.encrypted_password)
execute function public.prevent_portal_password_change();

revoke all on function public.prevent_portal_password_change() from public, anon, authenticated;

commit;
