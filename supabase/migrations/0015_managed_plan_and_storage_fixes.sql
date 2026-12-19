-- Tender Bill App — managed-plan gate and follow-up workspace fixes
-- Run after 0014_workspace_rls_hardening.sql.

-- Managed bid engagements require the Platinum/managed plan. Organisation
-- requests are made by members with billing authority (owner/admin by default,
-- configurable through org_role_permissions).
create or replace function public.has_managed_workspace(_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.is_active and p.subscription_tier = 'managed'
  ) or (
    _org is not null and exists (
      select 1 from public.organizations o
      where o.id = _org and o.is_active and o.subscription_tier = 'managed'
    )
  );
$$;
revoke execute on function public.has_managed_workspace(uuid) from public, anon;
grant execute on function public.has_managed_workspace(uuid) to authenticated, service_role;

create or replace function public.enforce_managed_request_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare monthly_count integer;
begin
  if auth.uid() is null
     or public.has_platform_permission('admin.users')
     or public.has_platform_permission('admin.support') then
    return new;
  end if;

  if new.status is distinct from 'requested'::public.managed_status_t
     or new.success_fee_pct is distinct from 3.00
     or new.platform_fee_pct is distinct from 3.00
     or new.assigned_consultant is not null
     or new.handled_by is not null
     or new.quote_notes is distinct from ''
     or new.consultant_notes is distinct from '' then
    raise exception 'Managed request workflow fields are platform-managed';
  end if;

  if not public.has_managed_workspace(new.org_id) then
    raise exception 'The managed bid service requires the Platinum plan';
  end if;
  if new.org_id is not null and not public.has_workspace_permission(new.org_id, 'org.billing') then
    raise exception 'Only members with billing authority can request managed work';
  end if;

  select count(*) into monthly_count
  from public.managed_requests r
  where r.created_at >= date_trunc('month', now())
    and r.status in ('requested','quoted','accepted','in_progress','submitted','awarded','unsuccessful')
    and ((new.org_id is not null and r.org_id = new.org_id)
         or (new.org_id is null and r.org_id is null and r.user_id = new.user_id));
  if monthly_count >= 4 then
    raise exception 'Monthly managed service limit reached';
  end if;
  return new;
end;
$$;
revoke execute on function public.enforce_managed_request_insert() from public, anon;
grant execute on function public.enforce_managed_request_insert() to authenticated, service_role;

-- API-key management is account/support administration, not a power of every
-- operational staff role. Owners/org admins retain normal workspace control.
drop policy if exists api_keys_select on public.api_keys;
create policy api_keys_select on public.api_keys for select to authenticated
  using (user_id = auth.uid()
         or (org_id is not null and public.is_org_admin(org_id))
         or public.has_platform_permission('admin.users')
         or public.has_platform_permission('admin.support'));

drop policy if exists api_keys_update on public.api_keys;
create policy api_keys_update on public.api_keys for update to authenticated
  using (user_id = auth.uid()
         or (org_id is not null and public.is_org_admin(org_id))
         or public.has_platform_permission('admin.users')
         or public.has_platform_permission('admin.support'))
  with check (user_id = auth.uid()
         or (org_id is not null and public.is_org_admin(org_id))
         or public.has_platform_permission('admin.users')
         or public.has_platform_permission('admin.support'));

-- Organisation profile edits follow org.profile.edit, not only org admin
-- membership. Privileged fields remain locked by protect_organization_authz.
drop policy if exists orgs_update on public.organizations;
create policy orgs_update on public.organizations for update to authenticated
  using (public.has_workspace_permission(id, 'org.profile.edit'))
  with check (public.has_workspace_permission(id, 'org.profile.edit'));

-- Storage reads and writes have different role requirements: paid viewers can
-- download documents, while only upload-capable roles can mutate objects.
create or replace function public.doc_storage_access(object_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare scope text := split_part(object_name, '/', 1);
begin
  if scope = 'user-' || auth.uid()::text then
    return public.is_paid_workspace(null) and public.has_workspace_permission(null, 'docs.view');
  end if;
  if scope ~ '^org-[0-9a-fA-F-]{36}$' then
    return public.is_org_member(substring(scope from 5)::uuid)
           and public.is_paid_workspace(substring(scope from 5)::uuid)
           and public.has_workspace_permission(substring(scope from 5)::uuid, 'docs.view');
  end if;
  return false;
exception when others then
  return false;
end;
$$;
revoke execute on function public.doc_storage_access(text) from public, anon;
grant execute on function public.doc_storage_access(text) to authenticated, service_role;

create or replace function public.doc_storage_write(object_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare scope text := split_part(object_name, '/', 1);
begin
  if scope = 'user-' || auth.uid()::text then
    return public.is_paid_workspace(null) and public.has_workspace_permission(null, 'docs.upload');
  end if;
  if scope ~ '^org-[0-9a-fA-F-]{36}$' then
    return public.is_org_member(substring(scope from 5)::uuid)
           and public.is_paid_workspace(substring(scope from 5)::uuid)
           and public.has_workspace_permission(substring(scope from 5)::uuid, 'docs.upload');
  end if;
  return false;
exception when others then
  return false;
end;
$$;
revoke execute on function public.doc_storage_write(text) from public, anon;
grant execute on function public.doc_storage_write(text) to authenticated, service_role;

drop policy if exists docs_objects_insert on storage.objects;
create policy docs_objects_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and public.doc_storage_write(name));
drop policy if exists docs_objects_update on storage.objects;
create policy docs_objects_update on storage.objects for update to authenticated
  using (bucket_id = 'documents' and public.doc_storage_write(name))
  with check (bucket_id = 'documents' and public.doc_storage_write(name));
drop policy if exists docs_objects_delete on storage.objects;
create policy docs_objects_delete on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and public.doc_storage_write(name));
