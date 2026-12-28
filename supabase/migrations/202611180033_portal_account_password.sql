begin;

alter table public.client_portal_accounts
  add column encrypted_password text;

revoke select (encrypted_password) on public.client_portal_accounts from public, anon, authenticated;

notify pgrst, 'reload schema';

commit;
