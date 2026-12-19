-- Tender Bill App — emergency RLS hardening
-- Run after 0012_usernames_and_api_keys.sql.
-- Keeps the current transitional RLS model usable while closing direct
-- PostgREST bypasses for privileged fields, paid gates, moderation, and caps.

-- ============ shared paid-workspace check ============
create or replace function public.is_paid_workspace(_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_platform_staff()
         or exists (
           select 1 from public.profiles p
           where p.id = auth.uid() and p.is_active and p.subscription_tier <> 'free'
         )
         or (
           _org is not null and exists (
             select 1 from public.organizations o
             where o.id = _org and o.is_active and o.subscription_tier <> 'free'
           )
         );
$$;
revoke execute on function public.is_paid_workspace(uuid) from public;
revoke execute on function public.is_paid_workspace(uuid) from anon;
grant execute on function public.is_paid_workspace(uuid) to authenticated, service_role;

-- ============ profiles: privileged fields are not self-service ============
create or replace function public.protect_profile_authz()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    return new;
  end if;

  if new.id is distinct from old.id or new.created_at is distinct from old.created_at then
    raise exception 'Profile identity fields are immutable';
  end if;

  if new.platform_role is distinct from old.platform_role
     and not exists (
       select 1 from public.profiles p
       where p.id = auth.uid() and p.is_active and p.platform_role = 'super_admin'::public.platform_role_t
     ) then
    raise exception 'Only a super administrator can change platform roles';
  end if;

  if (new.subscription_tier is distinct from old.subscription_tier
      or new.is_active is distinct from old.is_active
      or new.email is distinct from old.email)
     and not public.is_platform_admin() then
    raise exception 'Only platform administrators can change account privilege fields';
  end if;

  if new.account_type is distinct from old.account_type
     and not public.is_platform_admin()
     and current_setting('tb.internal_profile_write', true) <> 'on' then
    raise exception 'Only platform administrators can change account privilege fields';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_profile_authz on public.profiles;
create trigger trg_protect_profile_authz
  before update on public.profiles
  for each row execute function public.protect_profile_authz();
revoke execute on function public.protect_profile_authz() from public, anon;
grant execute on function public.protect_profile_authz() to authenticated, service_role;

-- ============ organisations: plan/type/status are platform-controlled ============
create or replace function public.protect_organization_authz()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.is_platform_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    if new.subscription_tier is distinct from 'free'
       or new.kind is distinct from 'business'
       or new.is_active is distinct from true then
      raise exception 'Organisation plan, type and status are platform-managed';
    end if;
    return new;
  end if;

  if new.id is distinct from old.id
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at
     or new.subscription_tier is distinct from old.subscription_tier
     or new.kind is distinct from old.kind
     or new.is_active is distinct from old.is_active then
    raise exception 'Organisation plan, type and status are platform-managed';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_organization_authz on public.organizations;
create trigger trg_protect_organization_authz
  before insert or update on public.organizations
  for each row execute function public.protect_organization_authz();
revoke execute on function public.protect_organization_authz() from public, anon;
grant execute on function public.protect_organization_authz() to authenticated, service_role;

-- The original organisation trigger marks the creator as a business account.
-- Permit that one internal transition while still blocking direct self-edits.
create or replace function public.handle_new_org()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.org_members (org_id, user_id, role)
  values (new.id, new.created_by, 'owner'::public.org_role_t);
  perform set_config('tb.internal_profile_write', 'on', true);
  update public.profiles set account_type = 'business'::public.account_type_t where id = new.created_by;
  return new;
end;
$$;
revoke execute on function public.handle_new_org() from public, anon;
grant execute on function public.handle_new_org() to authenticated, service_role;

-- ============ consultants: verification is platform-controlled ============
create or replace function public.protect_consultant_authz()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.is_platform_staff() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.user_id is distinct from auth.uid()
       or new.status is distinct from 'pending'::public.consultant_status_t
       or new.verified_by is not null then
      raise exception 'Consultant verification is platform-managed';
    end if;
    return new;
  end if;

  if new.user_id is distinct from old.user_id
     or new.status is distinct from old.status
     or new.verified_by is distinct from old.verified_by
     or new.created_at is distinct from old.created_at then
    raise exception 'Consultant verification is platform-managed';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_consultant_authz on public.consultant_profiles;
create trigger trg_protect_consultant_authz
  before insert or update on public.consultant_profiles
  for each row execute function public.protect_consultant_authz();
revoke execute on function public.protect_consultant_authz() from public, anon;
grant execute on function public.protect_consultant_authz() to authenticated, service_role;

-- ============ private listings: no self-publish or fee bypass ============
drop policy if exists direct_tenders_insert on public.direct_tenders;
create policy direct_tenders_insert on public.direct_tenders for insert to authenticated
  with check (public.is_org_member(org_id)
              and created_by = auth.uid()
              and (public.is_platform_staff()
                   or (status = 'awaiting_payment'
                       and publish_fee_usd = 20
                       and fee_paid = false)));

create or replace function public.protect_direct_tender_authz()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.is_platform_staff() then
    return new;
  end if;

  if new.id is distinct from old.id
     or new.org_id is distinct from old.org_id
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at
     or new.publish_fee_usd is distinct from old.publish_fee_usd
     or new.fee_paid is distinct from old.fee_paid
     or new.published_at is distinct from old.published_at
     or new.rejection_reason is distinct from old.rejection_reason then
    raise exception 'Listing moderation and fee fields are platform-managed';
  end if;

  if new.status is distinct from old.status and new.status <> 'closed' then
    raise exception 'Only platform staff can change listing review status';
  end if;

  if old.status not in ('pending', 'awaiting_payment')
     and (new.title is distinct from old.title
          or new.reference is distinct from old.reference
          or new.procuring_entity is distinct from old.procuring_entity
          or new.description is distinct from old.description
          or new.category_names is distinct from old.category_names
          or new.closing_ts is distinct from old.closing_ts
          or new.closing_date is distinct from old.closing_date
          or new.delivery_location is distinct from old.delivery_location
          or new.contact_email is distinct from old.contact_email
          or new.contact_phone is distinct from old.contact_phone) then
    raise exception 'Only pending listings can be edited';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_direct_tender_authz on public.direct_tenders;
create trigger trg_protect_direct_tender_authz
  before update on public.direct_tenders
  for each row execute function public.protect_direct_tender_authz();
revoke execute on function public.protect_direct_tender_authz() from public, anon;
grant execute on function public.protect_direct_tender_authz() to authenticated, service_role;

drop policy if exists direct_tenders_delete on public.direct_tenders;
create policy direct_tenders_delete on public.direct_tenders for delete to authenticated
  using (public.is_platform_staff()
         or (public.is_org_admin(org_id)
             and status in ('pending', 'rejected', 'awaiting_payment')));

-- ============ managed requests: cap + staff-managed workflow fields ============
create or replace function public.enforce_managed_request_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare monthly_count integer;
begin
  if auth.uid() is null or public.is_platform_staff() then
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

drop trigger if exists trg_managed_request_insert_guard on public.managed_requests;
create trigger trg_managed_request_insert_guard
  before insert on public.managed_requests
  for each row execute function public.enforce_managed_request_insert();
revoke execute on function public.enforce_managed_request_insert() from public, anon;
grant execute on function public.enforce_managed_request_insert() to authenticated, service_role;

-- Replace the narrower quote-field guard from 0005 with full workflow rules.
create or replace function public.protect_managed_quote()
returns trigger language plpgsql security definer set search_path = '' as $$
declare assignee boolean;
begin
  if auth.uid() is null or public.is_platform_staff() then
    return new;
  end if;

  assignee := old.assigned_consultant = auth.uid() and public.is_verified_consultant();

  if new.id is distinct from old.id
     or new.org_id is distinct from old.org_id
     or new.user_id is distinct from old.user_id
     or new.tender_id is distinct from old.tender_id
     or new.tender_title is distinct from old.tender_title
     or new.tender_entity is distinct from old.tender_entity
     or new.tender_closing is distinct from old.tender_closing
     or new.created_at is distinct from old.created_at
     or new.success_fee_pct is distinct from old.success_fee_pct
     or new.platform_fee_pct is distinct from old.platform_fee_pct
     or new.assigned_consultant is distinct from old.assigned_consultant
     or new.handled_by is distinct from old.handled_by
     or new.quote_notes is distinct from old.quote_notes then
    raise exception 'Managed request workflow fields are platform-managed';
  end if;

  if new.consultant_notes is distinct from old.consultant_notes and not assignee then
    raise exception 'Only the assigned consultant can update consultant notes';
  end if;

  if new.status is distinct from old.status then
    if assignee then
      if new.status not in ('in_progress','submitted','awarded','unsuccessful') then
        raise exception 'Assigned consultants cannot set that status';
      end if;
    elsif new.status not in ('accepted','declined','cancelled') then
      raise exception 'Clients can only accept, decline or cancel a managed request';
    end if;
  end if;

  return new;
end;
$$;
revoke execute on function public.protect_managed_quote() from public, anon;
grant execute on function public.protect_managed_quote() to authenticated, service_role;

-- ============ generated documents: paid-only at RLS level ============
drop policy if exists generated_docs_select on public.generated_docs;
create policy generated_docs_select on public.generated_docs for select to authenticated
  using ((user_id = auth.uid() or (org_id is not null and public.is_org_member(org_id)))
         and public.is_paid_workspace(org_id));

drop policy if exists generated_docs_insert on public.generated_docs;
create policy generated_docs_insert on public.generated_docs for insert to authenticated
  with check (user_id = auth.uid()
              and (org_id is null or public.is_org_member(org_id))
              and public.is_paid_workspace(org_id));

drop policy if exists generated_docs_update on public.generated_docs;
create policy generated_docs_update on public.generated_docs for update to authenticated
  using ((user_id = auth.uid() or (org_id is not null and public.is_org_member(org_id)))
         and public.is_paid_workspace(org_id))
  with check ((user_id = auth.uid() or (org_id is not null and public.is_org_member(org_id)))
              and public.is_paid_workspace(org_id));

drop policy if exists generated_docs_delete on public.generated_docs;
create policy generated_docs_delete on public.generated_docs for delete to authenticated
  using ((user_id = auth.uid() or (org_id is not null and public.is_org_admin(org_id)))
         and public.is_paid_workspace(org_id));

-- ============ vault storage: paid gate inside storage policy ============
create or replace function public.doc_storage_access(object_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare scope text := split_part(object_name, '/', 1);
begin
  if public.is_platform_staff() then
    return true;
  end if;
  if scope = 'user-' || auth.uid()::text then
    return public.is_paid_workspace(null);
  end if;
  if scope ~ '^org-[0-9a-fA-F-]{36}$' then
    return public.is_org_member(substring(scope from 5)::uuid)
           and public.is_paid_workspace(substring(scope from 5)::uuid);
  end if;
  return false;
exception when others then
  return false;
end;
$$;
revoke execute on function public.doc_storage_access(text) from public;
revoke execute on function public.doc_storage_access(text) from anon;
grant execute on function public.doc_storage_access(text) to authenticated, service_role;
