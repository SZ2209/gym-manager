begin;

lock table public.clients, public.client_portal_accounts, public.client_memberships,
  public.membership_charges, public.membership_cash_payments, public.membership_payment_voids
  in share row exclusive mode;

do $$
begin
  if exists (
    select 1 from public.client_portal_accounts as a
    join public.trainer_profiles as t on t.id = a.auth_user_id
  ) then
    raise exception 'Račun za portal povezan je s profilom trenera. Brisanje je zaustavljeno.';
  end if;
end;
$$;

-- Delete Auth users while their client links are still available.
with removed as (
  delete from auth.users as u
  using public.client_portal_accounts as a
  where u.id = a.auth_user_id
  returning u.id
)
select count(*) as uklonjeni_racuni_portala from removed;

delete from public.membership_payment_voids;
delete from public.membership_cash_payments;
delete from public.membership_charges;
delete from public.client_memberships;

-- Foreign keys clear individual assignments and delete group and weekly enrollments.
with removed as (
  delete from public.clients
  returning id
)
select count(*) as uklonjeni_klijenti from removed;

commit;
