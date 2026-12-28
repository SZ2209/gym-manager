begin;

create function public.delete_client_permanently(target_client uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  portal_user uuid;
begin
  perform public.require_training_staff(true);

  perform 1 from public.clients where id = target_client for update;
  if not found then return false; end if;

  select a.auth_user_id into portal_user
  from public.client_portal_accounts as a where a.client_id = target_client;
  if portal_user is not null then
    if exists (select 1 from public.trainer_profiles where id = portal_user) then
      raise exception 'Portal account belongs to training staff' using errcode = '23514';
    end if;
    delete from auth.users where id = portal_user;
  end if;

  -- Lock existing payments so a concurrent reversal waits until deletion finishes.
  perform 1 from public.membership_cash_payments where client_id = target_client for update;
  delete from public.membership_payment_voids as v
  using public.membership_cash_payments as p
  where v.payment_id = p.id and p.client_id = target_client;

  delete from public.membership_cash_payments where client_id = target_client;
  delete from public.membership_charges where client_id = target_client;
  delete from public.client_memberships where client_id = target_client;

  -- Client foreign keys remove group bookings and clear individual assignments.
  delete from public.clients where id = target_client;
  return true;
end;
$$;

revoke all on function public.delete_client_permanently(uuid) from public, anon, authenticated;
grant execute on function public.delete_client_permanently(uuid) to authenticated;

notify pgrst, 'reload schema';

commit;
