-- The owner can take the vendor role away (/admin/people) without deleting anything.
alter table public.business_accounts add column if not exists removed_at timestamptz;
-- True when removing the vendor (not the vendor themself) paused the listing, so giving the role back only un-pauses those.
alter table public.business_profiles add column if not exists hidden_by_owner boolean not null default false;

create or replace function public.set_vendor_removed(p_account uuid, p_removed boolean)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  update public.business_accounts
    set removed_at = case when p_removed then coalesce(removed_at, now()) end
    where id = p_account;
  if not found then raise exception 'No such vendor' using errcode = 'P0002'; end if;
  if p_removed then
    update public.business_profiles set is_paused = true, hidden_by_owner = true where account_id = p_account and not is_paused;
    delete from public.business_mobile_sessions where business_account_id = p_account;
  else
    update public.business_profiles set is_paused = false, hidden_by_owner = false where account_id = p_account and hidden_by_owner;
  end if;
end;
$$;
-- Called only by the server (service role), after requireOwner().
revoke all on function public.set_vendor_removed(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_vendor_removed(uuid, boolean) to service_role;
