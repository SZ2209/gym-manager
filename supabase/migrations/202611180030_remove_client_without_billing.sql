begin;

create function public.remove_client_without_billing(target_client uuid)
returns text
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.require_training_staff(true);

  perform 1 from public.clients where id = target_client for update;
  if not found then return 'missing'; end if;

  if exists (select 1 from public.membership_charges where client_id = target_client)
    or exists (select 1 from public.membership_cash_payments where client_id = target_client) then
    return 'has_billing';
  end if;

  delete from public.client_memberships where client_id = target_client;
  delete from public.clients where id = target_client;
  return 'removed';
end;
$$;

revoke all on function public.remove_client_without_billing(uuid) from public, anon, authenticated;
grant execute on function public.remove_client_without_billing(uuid) to authenticated;

commit;
