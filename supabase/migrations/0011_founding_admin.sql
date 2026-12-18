-- 0011: protected founding super-administrator
--
-- The platform owner's account can never be deleted, deactivated or demoted
-- from super_admin. Matched by email so the protection holds regardless of
-- the account's id. The profiles trigger also fires on cascade deletes, which
-- blocks deletion of the underlying auth.users row.

create or replace function public.protect_founding_admin()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if lower(old.email) = 'munyamuzvidziwa19@gmail.com' then
    if tg_op = 'DELETE' then
      raise exception 'The founding administrator account cannot be deleted';
    end if;
    if new.platform_role is distinct from 'super_admin'::public.platform_role_t
       or new.is_active = false
       or lower(new.email) is distinct from lower(old.email) then
      raise exception 'The founding administrator account cannot be demoted, deactivated or re-identified';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

create trigger trg_protect_founding_admin
  before update or delete on public.profiles
  for each row execute function public.protect_founding_admin();
