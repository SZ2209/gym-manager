begin;

lock table public.clients, public.client_memberships, public.membership_charges,
  public.membership_cash_payments in share row exclusive mode;

do $$
begin
  if exists (select 1 from public.membership_charges)
    or exists (select 1 from public.membership_cash_payments) then
    raise exception 'Brisanje zaustavljeno: postoje obračuni ili uplate. Financijski zapisi i klijenti su sačuvani.';
  end if;
end;
$$;

delete from public.client_memberships;

with removed as (
  delete from public.clients
  returning id
)
select count(*) as uklonjeno_klijenata from removed;

commit;
