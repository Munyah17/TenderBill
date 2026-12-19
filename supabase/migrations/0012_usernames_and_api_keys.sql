-- Tender Bill App — usernames and integration API keys
-- Run after 0011_founding_admin.sql.

-- ============ profile usernames ============
alter table public.profiles add column if not exists username text;

-- Usernames are login identifiers: stable, lowercase, URL/token-safe.
alter table public.profiles drop constraint if exists profiles_username_format;
alter table public.profiles add constraint profiles_username_format
  check (username is null or username ~ '^[a-z0-9_]{3,32}$');

create unique index if not exists profiles_username_key on public.profiles (username)
  where username is not null;

-- Preserve username metadata for newly registered users.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name, username, platform_role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    nullif(lower(trim(coalesce(new.raw_user_meta_data ->> 'username', ''))), ''),
    case when not exists (select 1 from public.profiles where platform_role = 'super_admin'::public.platform_role_t)
         then 'super_admin'::public.platform_role_t else null end
  );
  return new;
end;
$$;

-- Founding administrator login handle. The account can still sign in by email;
-- this only adds the alternate identifier.
update public.profiles
set username = 'munyah'
where id = '873c32d7-6c70-4f91-b77a-5885682e0e73'::uuid
  and username is null;

-- The founding handle is part of the protected account identity.
create or replace function public.protect_founding_admin()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if lower(old.email) = 'munyamuzvidziwa19@gmail.com' then
    if tg_op = 'DELETE' then
      raise exception 'The founding administrator account cannot be deleted';
    end if;
    if new.platform_role is distinct from 'super_admin'::public.platform_role_t
       or new.is_active = false
       or lower(new.email) is distinct from lower(old.email)
       or new.username is distinct from old.username then
      raise exception 'The founding administrator account cannot be demoted, deactivated or re-identified';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

-- ============ integration API keys ============
create table if not exists public.api_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  org_id uuid references public.organizations(id) on delete cascade,
  name text not null,
  prefix text not null,
  key_hash text not null unique,
  scopes text[] not null default '{read}',
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.api_keys enable row level security;

alter table public.api_keys drop constraint if exists api_keys_scopes_check;
alter table public.api_keys add constraint api_keys_scopes_check
  check (cardinality(scopes) > 0 and scopes <@ array['read','write']::text[]);
alter table public.api_keys drop constraint if exists api_keys_write_requires_org;
alter table public.api_keys add constraint api_keys_write_requires_org
  check (org_id is not null or not ('write' = any(scopes)));

create index if not exists api_keys_workspace_idx on public.api_keys (org_id, user_id);
create index if not exists api_keys_active_idx on public.api_keys (key_hash) where revoked_at is null;

-- Metadata is visible to the key creator, org admins for org-scoped keys, and
-- platform staff. Key secrets are never readable because only hashes are stored.
create policy api_keys_select on public.api_keys for select to authenticated
  using (user_id = auth.uid()
         or (org_id is not null and public.is_org_admin(org_id))
         or public.is_platform_staff());
create policy api_keys_insert on public.api_keys for insert to authenticated
  with check (user_id = auth.uid()
              and (org_id is null or public.is_org_admin(org_id)));
create policy api_keys_update on public.api_keys for update to authenticated
  using (user_id = auth.uid()
         or (org_id is not null and public.is_org_admin(org_id))
         or public.is_platform_staff())
  with check ((user_id = auth.uid()
              or (org_id is not null and public.is_org_admin(org_id))
              or public.is_platform_staff())
              and revoked_at is not null);

-- API clients may only revoke keys through the authenticated route; immutable
-- credential/workspace fields can never be rewritten under RLS. Service-role
-- last_used_at updates have auth.uid() = null and bypass this trigger.
create or replace function public.protect_api_key_row()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then
    if new.user_id is distinct from old.user_id
       or new.org_id is distinct from old.org_id
       or new.name is distinct from old.name
       or new.prefix is distinct from old.prefix
       or new.key_hash is distinct from old.key_hash
       or new.scopes is distinct from old.scopes
       or new.last_used_at is distinct from old.last_used_at
       or new.created_at is distinct from old.created_at
       or new.revoked_at is null then
      raise exception 'API keys can only be revoked; credential fields are immutable';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_protect_api_key_row
  before update on public.api_keys
  for each row execute function public.protect_api_key_row();

-- PostgREST needs table privileges in addition to RLS policies. Existing
-- migrations relied on defaults that were absent on this project.
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant all on tables to service_role;
