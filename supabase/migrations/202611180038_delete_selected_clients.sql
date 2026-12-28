begin;

create function public.delete_selected_clients(target_clients uuid[])
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  target_client uuid;
  removed integer := 0;
begin
  perform public.require_training_staff(true);
  if coalesce(cardinality(target_clients), 0) = 0 or array_position(target_clients, null::uuid) is not null then
    raise exception 'Expected selected clients' using errcode = '22023';
  end if;

  for target_client in select distinct id from unnest(target_clients) as selected(id) order by id
  loop
    if public.delete_client_permanently(target_client) then
      removed := removed + 1;
    end if;
  end loop;
  return removed;
end;
$$;

revoke all on function public.delete_selected_clients(uuid[]) from public, anon, authenticated;
grant execute on function public.delete_selected_clients(uuid[]) to authenticated;

notify pgrst, 'reload schema';

commit;
