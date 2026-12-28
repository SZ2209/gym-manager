begin;

alter table public.client_portal_accounts
  add column username text
    check (username is null or username ~ '^[a-z0-9][a-z0-9._-]{2,47}$'),
  add constraint client_portal_accounts_username_key unique (username);

commit;
