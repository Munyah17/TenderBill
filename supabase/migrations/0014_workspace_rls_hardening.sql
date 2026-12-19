-- Tender Bill App — workspace RLS hardening
-- Run after 0013_rls_hardening.sql.
-- Encodes the app's role boundaries in Postgres so direct PostgREST calls
-- cannot bypass API-only checks for staff powers, org roles, paid tools,
-- bids/documents, team invites, or audit integrity.

-- ============ permission helpers mirroring lib/permissions.ts ============
create or replace function public.has_platform_permission(_permission text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  _role public.platform_role_t;
  _base text[] := array[
    'tenders.view','tenders.save','tenders.follow','tenders.compare','searches.save',
    'bids.view','bids.create','bids.edit','docs.view','docs.upload',
    'pricing.manage','analytics.view'
  ];
  _allowed text[];
begin
  select platform_role into _role from public.profiles
  where id = auth.uid() and is_active;
  if _role is null then return false; end if;
  if _role = 'super_admin' then return true; end if;

  _allowed := _base || case _role
    when 'platform_admin' then array[
      'admin.users','admin.orgs','admin.sync','admin.support','admin.audit','tenderdata.manage'
    ]
    when 'tender_data_manager' then array['admin.sync','tenderdata.manage']
    when 'support_officer' then array['admin.support']
    when 'egp_officer' then array['procure.manage','recommend.view']
    else array[]::text[]
  end;
  return _permission = any(_allowed);
end;
$$;
revoke execute on function public.has_platform_permission(text) from public, anon;
grant execute on function public.has_platform_permission(text) to authenticated, service_role;

create or replace function public.has_workspace_permission(_org uuid, _permission text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  _role public.org_role_t;
  _override boolean;
  _tender_perms text[] := array[
    'tenders.view','tenders.save','tenders.follow','tenders.compare','searches.save'
  ];
  _personal_perms text[] := array[
    'tenders.view','tenders.save','tenders.follow','tenders.compare','searches.save',
    'bids.view','bids.create','bids.edit','docs.view','docs.upload',
    'pricing.manage','analytics.view'
  ];
  _allowed text[];
begin
  if _permission like 'admin.%' or _permission in ('tenderdata.manage','procure.manage') then
    return public.has_platform_permission(_permission);
  end if;
  if _org is null then
    return public.has_platform_permission(_permission) or _permission = any(_personal_perms);
  end if;

  select m.role into _role
  from public.org_members m
  join public.organizations o on o.id = m.org_id and o.is_active
  where m.org_id = _org and m.user_id = auth.uid();
  if _role is null then return false; end if;

  select allowed into _override from public.org_role_permissions
  where org_id = _org and role = _role and permission = _permission;
  if found then return _override; end if;

  _allowed := case _role
    when 'owner' then _tender_perms || array[
      'tenders.list',
      'bids.view','bids.create','bids.edit','bids.assign','bids.submit','bids.approve','bids.delete',
      'pricing.manage','docs.view','docs.upload','compliance.manage',
      'team.view','team.invite','team.manage','org.profile.edit','org.billing',
      'analytics.view','recommend.view'
    ]
    when 'admin' then _tender_perms || array[
      'bids.view','bids.create','bids.edit','bids.assign','bids.submit','bids.approve','bids.delete',
      'pricing.manage','docs.view','docs.upload','compliance.manage',
      'team.view','team.invite','team.manage','org.profile.edit','org.billing','analytics.view'
    ]
    when 'bid_manager' then _tender_perms || array[
      'bids.view','bids.create','bids.edit','bids.assign','bids.submit',
      'docs.view','docs.upload','team.view','team.invite','analytics.view'
    ]
    when 'bid_preparation' then _tender_perms || array[
      'bids.view','bids.create','bids.edit','docs.view','docs.upload','team.view'
    ]
    when 'finance' then _tender_perms || array[
      'bids.view','bids.edit','pricing.manage','docs.view','docs.upload','team.view','analytics.view'
    ]
    when 'compliance' then _tender_perms || array[
      'bids.view','compliance.manage','docs.view','docs.upload','team.view','analytics.view'
    ]
    when 'executive' then _tender_perms || array[
      'bids.view','bids.approve','docs.view','team.view','analytics.view'
    ]
    when 'viewer' then _tender_perms || array['bids.view','docs.view','team.view']
    when 'vendor' then _tender_perms || array[
      'tenders.list','bids.view','bids.create','bids.edit','docs.view','docs.upload',
      'team.view','team.invite','team.manage','org.profile.edit','analytics.view','recommend.view'
    ]
    else array[]::text[]
  end;
  return _permission = any(_allowed);
end;
$$;
revoke execute on function public.has_workspace_permission(uuid, text) from public, anon;
grant execute on function public.has_workspace_permission(uuid, text) to authenticated, service_role;

create or replace function public.bid_has_permission(_bid uuid, _permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.bids b
    where b.id = _bid
      and ((b.org_id is null and b.user_id = auth.uid()
            and public.has_workspace_permission(null, _permission))
           or (b.org_id is not null and public.has_workspace_permission(b.org_id, _permission)))
  );
$$;
revoke execute on function public.bid_has_permission(uuid, text) from public, anon;
grant execute on function public.bid_has_permission(uuid, text) to authenticated, service_role;

-- ============ precise platform-staff boundaries ============
drop policy if exists tenders_manage on public.tenders;
create policy tenders_manage on public.tenders for update to authenticated
  using (public.has_platform_permission('tenderdata.manage'))
  with check (public.has_platform_permission('tenderdata.manage'));

drop policy if exists sync_runs_read on public.sync_runs;
create policy sync_runs_read on public.sync_runs for select to authenticated
  using (public.has_platform_permission('admin.sync') or public.has_platform_permission('tenderdata.manage'));

drop policy if exists audit_insert on public.audit_log;
drop policy if exists audit_select on public.audit_log;
create policy audit_select on public.audit_log for select to authenticated
  using (public.has_platform_permission('admin.audit')
         or (org_id is not null and public.is_org_admin(org_id)));

-- Paid integration keys and paid price data can no longer be minted/read via
-- direct table access on the free tier.
drop policy if exists api_keys_insert on public.api_keys;
create policy api_keys_insert on public.api_keys for insert to authenticated
  with check (user_id = auth.uid()
              and (org_id is null or public.is_org_admin(org_id))
              and public.is_paid_workspace(org_id));

drop policy if exists price_items_select on public.price_items;
create policy price_items_select on public.price_items for select to authenticated
  using (public.is_paid_workspace(null));

-- Consultant review is account/support work, not a generic staff power.
create or replace function public.protect_consultant_authz()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null
     or public.has_platform_permission('admin.users')
     or public.has_platform_permission('admin.support') then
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

drop policy if exists consultants_select on public.consultant_profiles;
create policy consultants_select on public.consultant_profiles for select to authenticated
  using (user_id = auth.uid()
         or public.has_platform_permission('admin.users')
         or public.has_platform_permission('admin.support'));

drop policy if exists consultants_update on public.consultant_profiles;
create policy consultants_update on public.consultant_profiles for update to authenticated
  using (user_id = auth.uid()
         or public.has_platform_permission('admin.users')
         or public.has_platform_permission('admin.support'))
  with check (user_id = auth.uid()
         or public.has_platform_permission('admin.users')
         or public.has_platform_permission('admin.support'));

-- Listing moderation belongs to procure.manage (super_admin / eGP officer).
create or replace function public.protect_direct_tender_authz()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.has_platform_permission('procure.manage') then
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

drop policy if exists direct_tenders_select on public.direct_tenders;
create policy direct_tenders_select on public.direct_tenders for select to authenticated
  using (status = 'published' or public.is_org_member(org_id)
         or public.has_platform_permission('procure.manage'));

drop policy if exists direct_tenders_insert on public.direct_tenders;
create policy direct_tenders_insert on public.direct_tenders for insert to authenticated
  with check (created_by = auth.uid()
              and ((public.has_platform_permission('procure.manage')
                    and public.is_org_member(org_id))
                   or (public.has_workspace_permission(org_id, 'tenders.list')
                       and status = 'awaiting_payment'
                       and publish_fee_usd = 20
                       and fee_paid = false)));

drop policy if exists direct_tenders_update on public.direct_tenders;
create policy direct_tenders_update on public.direct_tenders for update to authenticated
  using (public.has_platform_permission('procure.manage')
         or public.has_workspace_permission(org_id, 'tenders.list'))
  with check (public.has_platform_permission('procure.manage')
              or public.has_workspace_permission(org_id, 'tenders.list'));

drop policy if exists direct_tenders_delete on public.direct_tenders;
create policy direct_tenders_delete on public.direct_tenders for delete to authenticated
  using (public.has_platform_permission('procure.manage')
         or (public.is_org_admin(org_id)
             and status in ('pending', 'rejected', 'awaiting_payment')));

-- Managed requests are account/support work plus assigned consultants.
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

create or replace function public.protect_managed_quote()
returns trigger language plpgsql security definer set search_path = '' as $$
declare assignee boolean;
begin
  if auth.uid() is null
     or public.has_platform_permission('admin.users')
     or public.has_platform_permission('admin.support') then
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

drop policy if exists managed_select on public.managed_requests;
create policy managed_select on public.managed_requests for select to authenticated
  using (user_id = auth.uid()
         or (org_id is not null and public.is_org_member(org_id))
         or public.has_platform_permission('admin.users')
         or public.has_platform_permission('admin.support'));

drop policy if exists managed_update on public.managed_requests;
create policy managed_update on public.managed_requests for update to authenticated
  using (public.has_platform_permission('admin.users')
         or public.has_platform_permission('admin.support')
         or user_id = auth.uid()
         or (org_id is not null and public.is_org_admin(org_id)))
  with check (public.has_platform_permission('admin.users')
         or public.has_platform_permission('admin.support')
         or user_id = auth.uid()
         or (org_id is not null and public.is_org_admin(org_id)));

-- ============ bids: role permissions, assignment and approval gates ============
create or replace function public.protect_bid_authz()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;

  if tg_op = 'INSERT' then
    if new.user_id is distinct from auth.uid()
       or new.created_by is distinct from auth.uid()
       or new.assigned_to is not null then
      raise exception 'Bid ownership fields are server-managed';
    end if;
    if (new.status = 'approved'::public.bid_status_t
        and not public.has_workspace_permission(new.org_id, 'bids.approve'))
       or (new.status = 'submitted'::public.bid_status_t
           and not public.has_workspace_permission(new.org_id, 'bids.submit')) then
      raise exception 'You cannot set that bid status';
    end if;
    return new;
  end if;

  if new.id is distinct from old.id
     or new.org_id is distinct from old.org_id
     or new.user_id is distinct from old.user_id
     or new.created_by is distinct from old.created_by
     or new.tender_id is distinct from old.tender_id
     or new.created_at is distinct from old.created_at then
    raise exception 'Bid ownership fields are immutable';
  end if;

  if new.assigned_to is distinct from old.assigned_to then
    if not public.has_workspace_permission(new.org_id, 'bids.assign') then
      raise exception 'You cannot assign this bid';
    end if;
    if new.assigned_to is not null then
      if new.org_id is null then
        if new.assigned_to <> new.user_id then
          raise exception 'Assignees must belong to the active workspace';
        end if;
      elsif not exists (
        select 1 from public.org_members m
        where m.org_id = new.org_id and m.user_id = new.assigned_to
      ) then
        raise exception 'Assignees must belong to the active organisation';
      end if;
    end if;
  end if;

  if (new.status is distinct from old.status and new.status = 'approved'::public.bid_status_t
      and not public.has_workspace_permission(new.org_id, 'bids.approve'))
     or (new.status is distinct from old.status and new.status = 'submitted'::public.bid_status_t
         and not public.has_workspace_permission(new.org_id, 'bids.submit')) then
    raise exception 'You cannot set that bid status';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_bid_authz on public.bids;
create trigger trg_protect_bid_authz
  before insert or update on public.bids
  for each row execute function public.protect_bid_authz();
revoke execute on function public.protect_bid_authz() from public, anon;
grant execute on function public.protect_bid_authz() to authenticated, service_role;

drop policy if exists bids_select on public.bids;
create policy bids_select on public.bids for select to authenticated
  using (user_id = auth.uid()
         or assigned_to = auth.uid()
         or (org_id is not null and public.has_workspace_permission(org_id, 'bids.view')));

drop policy if exists bids_insert on public.bids;
create policy bids_insert on public.bids for insert to authenticated
  with check (created_by = auth.uid()
              and user_id = auth.uid()
              and ((org_id is null and public.has_workspace_permission(null, 'bids.create'))
                   or (org_id is not null and public.has_workspace_permission(org_id, 'bids.create'))));

drop policy if exists bids_update on public.bids;
create policy bids_update on public.bids for update to authenticated
  using ((org_id is null and user_id = auth.uid()
          and public.has_workspace_permission(null, 'bids.edit'))
         or (org_id is not null and public.has_workspace_permission(org_id, 'bids.edit')))
  with check ((org_id is null and user_id = auth.uid()
          and public.has_workspace_permission(null, 'bids.edit'))
         or (org_id is not null and public.has_workspace_permission(org_id, 'bids.edit')));

drop policy if exists bids_delete on public.bids;
create policy bids_delete on public.bids for delete to authenticated
  using ((org_id is null and created_by = auth.uid())
         or (org_id is not null and public.has_workspace_permission(org_id, 'bids.delete')));

drop policy if exists tasks_all on public.bid_tasks;
drop policy if exists tasks_select on public.bid_tasks;
create policy tasks_select on public.bid_tasks for select to authenticated
  using (public.bid_has_permission(bid_id, 'bids.view'));
drop policy if exists tasks_insert on public.bid_tasks;
create policy tasks_insert on public.bid_tasks for insert to authenticated
  with check (created_by = auth.uid() and public.bid_has_permission(bid_id, 'bids.edit'));
drop policy if exists tasks_update on public.bid_tasks;
create policy tasks_update on public.bid_tasks for update to authenticated
  using (public.bid_has_permission(bid_id, 'bids.edit'))
  with check (public.bid_has_permission(bid_id, 'bids.edit'));
drop policy if exists tasks_delete on public.bid_tasks;
create policy tasks_delete on public.bid_tasks for delete to authenticated
  using (public.bid_has_permission(bid_id, 'bids.edit'));

create or replace function public.protect_bid_task()
returns trigger language plpgsql security definer set search_path = '' as $$
declare _bid record;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  select id, org_id, user_id into _bid from public.bids where id = coalesce(new.bid_id, old.bid_id);
  if tg_op = 'INSERT' then
    if new.created_by is distinct from auth.uid() then
      raise exception 'Task creator is server-managed';
    end if;
  else
    if new.id is distinct from old.id
       or new.bid_id is distinct from old.bid_id
       or new.created_by is distinct from old.created_by
       or new.created_at is distinct from old.created_at then
      raise exception 'Task ownership fields are immutable';
    end if;
  end if;
  if new.assignee is not null then
    if _bid.org_id is null then
      if new.assignee <> _bid.user_id then raise exception 'Assignees must belong to the active workspace'; end if;
    elsif not exists (select 1 from public.org_members m where m.org_id = _bid.org_id and m.user_id = new.assignee) then
      raise exception 'Assignees must belong to the active organisation';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_protect_bid_task on public.bid_tasks;
create trigger trg_protect_bid_task
  before insert or update on public.bid_tasks
  for each row execute function public.protect_bid_task();
revoke execute on function public.protect_bid_task() from public, anon;
grant execute on function public.protect_bid_task() to authenticated, service_role;

drop policy if exists comments_all on public.bid_comments;
drop policy if exists comments_select on public.bid_comments;
create policy comments_select on public.bid_comments for select to authenticated
  using (public.bid_has_permission(bid_id, 'bids.view'));
drop policy if exists comments_insert on public.bid_comments;
create policy comments_insert on public.bid_comments for insert to authenticated
  with check (user_id = auth.uid() and public.bid_has_permission(bid_id, 'bids.view'));
-- No authenticated update/delete: comments are append-only outside service role.

-- ============ document vault permissions + paid file metadata ============
create or replace function public.protect_document_authz()
returns trigger language plpgsql security definer set search_path = '' as $$
declare expected_path text;
begin
  if auth.uid() is null then return new; end if;

  if tg_op = 'INSERT' then
    if new.user_id is distinct from auth.uid()
       or new.storage_path is not null
       or new.file_name is not null
       or new.file_size is not null
       or new.file_type is not null then
      raise exception 'Document storage fields are server-managed';
    end if;
    return new;
  end if;

  if new.id is distinct from old.id
     or new.org_id is distinct from old.org_id
     or new.user_id is distinct from old.user_id
     or new.created_at is distinct from old.created_at then
    raise exception 'Document ownership fields are immutable';
  end if;

  if new.storage_path is distinct from old.storage_path
     or new.file_name is distinct from old.file_name
     or new.file_size is distinct from old.file_size
     or new.file_type is distinct from old.file_type then
    if not public.is_paid_workspace(new.org_id) then
      raise exception 'File storage is a paid feature';
    end if;
    expected_path := coalesce('org-' || new.org_id::text, 'user-' || new.user_id::text) || '/' || new.id::text;
    if new.storage_path is not null and new.storage_path <> expected_path then
      raise exception 'Document storage path is server-managed';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_protect_document_authz on public.documents;
create trigger trg_protect_document_authz
  before insert or update on public.documents
  for each row execute function public.protect_document_authz();
revoke execute on function public.protect_document_authz() from public, anon;
grant execute on function public.protect_document_authz() to authenticated, service_role;

drop policy if exists documents_select on public.documents;
create policy documents_select on public.documents for select to authenticated
  using (user_id = auth.uid()
         or (org_id is not null and public.has_workspace_permission(org_id, 'docs.view')));

drop policy if exists documents_insert on public.documents;
create policy documents_insert on public.documents for insert to authenticated
  with check (user_id = auth.uid()
              and ((org_id is null and public.has_workspace_permission(null, 'docs.upload'))
                   or (org_id is not null and public.has_workspace_permission(org_id, 'docs.upload'))));

drop policy if exists documents_update on public.documents;
create policy documents_update on public.documents for update to authenticated
  using ((org_id is null and user_id = auth.uid()
          and public.has_workspace_permission(null, 'docs.upload'))
         or (org_id is not null
             and (public.has_workspace_permission(org_id, 'docs.upload')
                  or public.has_workspace_permission(org_id, 'compliance.manage'))))
  with check ((org_id is null and user_id = auth.uid()
          and public.has_workspace_permission(null, 'docs.upload'))
         or (org_id is not null
             and (public.has_workspace_permission(org_id, 'docs.upload')
                  or public.has_workspace_permission(org_id, 'compliance.manage'))));

drop policy if exists documents_delete on public.documents;
create policy documents_delete on public.documents for delete to authenticated
  using ((org_id is null and user_id = auth.uid())
         or (org_id is not null
             and (user_id = auth.uid()
                  or public.has_workspace_permission(org_id, 'compliance.manage'))));

create or replace function public.doc_storage_access(object_name text)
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
revoke execute on function public.doc_storage_access(text) from public, anon;
grant execute on function public.doc_storage_access(text) to authenticated, service_role;

-- ============ team membership, invites, and permission overrides ============
create or replace function public.handle_new_org()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('tb.internal_org_write', 'on', true);
  insert into public.org_members (org_id, user_id, role)
  values (new.id, new.created_by, 'owner'::public.org_role_t);
  perform set_config('tb.internal_profile_write', 'on', true);
  update public.profiles set account_type = 'business'::public.account_type_t where id = new.created_by;
  return new;
end;
$$;
revoke execute on function public.handle_new_org() from public, anon;
grant execute on function public.handle_new_org() to authenticated, service_role;

create or replace function public.accept_invite(_invite uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare i record;
begin
  select * into i from public.org_invites
   where id = _invite and accepted_at is null
     and lower(email) = lower(coalesce(auth.jwt() ->> 'email',''));
  if not found then raise exception 'invite not found'; end if;
  if exists (select 1 from public.org_members where org_id = i.org_id and user_id = auth.uid()) then
    raise exception 'You already belong to this organisation';
  end if;
  perform set_config('tb.internal_org_write', 'on', true);
  perform set_config('tb.internal_profile_write', 'on', true);
  insert into public.org_members (org_id, user_id, role, invited_by)
  values (i.org_id, auth.uid(), i.role, i.invited_by);
  update public.org_invites set accepted_at = now() where id = i.id;
  update public.profiles set account_type = 'business'::public.account_type_t where id = auth.uid();
end;
$$;
revoke execute on function public.accept_invite(uuid) from public, anon;
grant execute on function public.accept_invite(uuid) to authenticated, service_role;

create or replace function public.protect_org_membership_authz()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return coalesce(new, old); end if;

  if tg_op = 'INSERT' then
    if current_setting('tb.internal_org_write', true) <> 'on' then
      raise exception 'Membership changes require an organisation invite';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.user_id <> auth.uid()
       and old.role in ('admin'::public.org_role_t, 'vendor'::public.org_role_t)
       and public.my_org_role(old.org_id) not in ('owner'::public.org_role_t, 'admin'::public.org_role_t) then
      raise exception 'Only owners and admins can manage privileged organisation roles';
    end if;
    if old.role = 'owner'::public.org_role_t then
      if public.my_org_role(old.org_id) <> 'owner'::public.org_role_t then
        raise exception 'Only owners can remove another owner';
      end if;
      if not exists (select 1 from public.org_members m
                     where m.org_id = old.org_id and m.user_id <> old.user_id
                       and m.role = 'owner'::public.org_role_t) then
        raise exception 'An organisation must retain at least one owner';
      end if;
    end if;
    return old;
  end if;

  if new.org_id is distinct from old.org_id
     or new.user_id is distinct from old.user_id
     or new.created_at is distinct from old.created_at then
    raise exception 'Membership identity fields are immutable';
  end if;

  if new.user_id = auth.uid()
     and new.role is distinct from old.role
     and public.my_org_role(old.org_id) <> 'owner'::public.org_role_t then
    raise exception 'You cannot change your own organisation role';
  end if;

  if (new.role in ('admin'::public.org_role_t, 'vendor'::public.org_role_t)
      or old.role in ('admin'::public.org_role_t, 'vendor'::public.org_role_t))
     and public.my_org_role(old.org_id) not in ('owner'::public.org_role_t, 'admin'::public.org_role_t) then
    raise exception 'Only owners and admins can manage privileged organisation roles';
  end if;

  if (new.role = 'owner'::public.org_role_t or old.role = 'owner'::public.org_role_t)
     and public.my_org_role(old.org_id) <> 'owner'::public.org_role_t then
    raise exception 'Only owners can change organisation ownership';
  end if;

  if old.role = 'owner'::public.org_role_t
     and new.role <> 'owner'::public.org_role_t
     and not exists (select 1 from public.org_members m
                     where m.org_id = old.org_id and m.user_id <> old.user_id
                       and m.role = 'owner'::public.org_role_t) then
    raise exception 'An organisation must retain at least one owner';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_protect_org_membership_authz on public.org_members;
create trigger trg_protect_org_membership_authz
  before insert or update or delete on public.org_members
  for each row execute function public.protect_org_membership_authz();
revoke execute on function public.protect_org_membership_authz() from public, anon;
grant execute on function public.protect_org_membership_authz() to authenticated, service_role;

drop policy if exists members_insert on public.org_members;
create policy members_insert on public.org_members for insert to authenticated
  with check (public.is_org_admin(org_id));

drop policy if exists members_update on public.org_members;
create policy members_update on public.org_members for update to authenticated
  using (public.has_workspace_permission(org_id, 'team.manage'))
  with check (public.has_workspace_permission(org_id, 'team.manage'));

drop policy if exists members_delete on public.org_members;
create policy members_delete on public.org_members for delete to authenticated
  using (user_id = auth.uid() or public.has_workspace_permission(org_id, 'team.manage'));

create or replace function public.protect_org_invite_authz()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return coalesce(new, old); end if;

  if tg_op = 'INSERT' then
    new.invited_by := auth.uid();
    if new.role = 'owner'::public.org_role_t
       and public.my_org_role(new.org_id) <> 'owner'::public.org_role_t then
      raise exception 'Only owners can invite another owner';
    end if;
    if new.role in ('admin'::public.org_role_t, 'vendor'::public.org_role_t)
       and public.my_org_role(new.org_id) not in ('owner'::public.org_role_t, 'admin'::public.org_role_t) then
      raise exception 'Only owners and admins can invite privileged organisation roles';
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if current_setting('tb.internal_org_write', true) <> 'on' then
      raise exception 'Invites can only be accepted through the invite flow';
    end if;
    return new;
  end if;

  if old.accepted_at is not null then
    raise exception 'Accepted invites cannot be deleted';
  end if;
  return old;
end;
$$;
drop trigger if exists trg_protect_org_invite_authz on public.org_invites;
create trigger trg_protect_org_invite_authz
  before insert or update or delete on public.org_invites
  for each row execute function public.protect_org_invite_authz();
revoke execute on function public.protect_org_invite_authz() from public, anon;
grant execute on function public.protect_org_invite_authz() to authenticated, service_role;

drop policy if exists invites_org_admins on public.org_invites;
drop policy if exists invites_select on public.org_invites;
create policy invites_select on public.org_invites for select to authenticated
  using (public.has_workspace_permission(org_id, 'team.invite')
         or public.has_workspace_permission(org_id, 'team.manage'));
drop policy if exists invites_insert on public.org_invites;
create policy invites_insert on public.org_invites for insert to authenticated
  with check (public.has_workspace_permission(org_id, 'team.invite'));
drop policy if exists invites_delete on public.org_invites;
create policy invites_delete on public.org_invites for delete to authenticated
  using (accepted_at is null
         and (public.has_workspace_permission(org_id, 'team.invite')
              or public.has_workspace_permission(org_id, 'team.manage')));
-- No authenticated invite update policy: acceptance happens through accept_invite().

create or replace function public.protect_org_permission_override()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then return old; end if;
  if new.role = 'owner'::public.org_role_t
     or new.permission like 'admin.%'
     or new.permission in ('tenderdata.manage','procure.manage') then
    raise exception 'Platform and owner permissions cannot be overridden';
  end if;
  if tg_op = 'UPDATE'
     and (new.org_id is distinct from old.org_id
          or new.role is distinct from old.role
          or new.permission is distinct from old.permission) then
    raise exception 'Permission override identity fields are immutable';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_protect_org_permission_override on public.org_role_permissions;
create trigger trg_protect_org_permission_override
  before insert or update or delete on public.org_role_permissions
  for each row execute function public.protect_org_permission_override();
revoke execute on function public.protect_org_permission_override() from public, anon;
grant execute on function public.protect_org_permission_override() to authenticated, service_role;

drop policy if exists orp_write on public.org_role_permissions;
create policy orp_write on public.org_role_permissions for all to authenticated
  using (public.is_org_admin(org_id))
  with check (public.is_org_admin(org_id));

-- Notifications are system-created; users may only mark their own as read.
create or replace function public.protect_notification_authz()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  if new.id is distinct from old.id
     or new.user_id is distinct from old.user_id
     or new.type is distinct from old.type
     or new.title is distinct from old.title
     or new.body is distinct from old.body
     or new.link is distinct from old.link
     or new.created_at is distinct from old.created_at then
    raise exception 'Notification content is system-managed';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_protect_notification_authz on public.notifications;
create trigger trg_protect_notification_authz
  before update on public.notifications
  for each row execute function public.protect_notification_authz();
revoke execute on function public.protect_notification_authz() from public, anon;
grant execute on function public.protect_notification_authz() to authenticated, service_role;

alter table public.followed_tenders drop constraint if exists followed_tenders_kind_check;
alter table public.followed_tenders add constraint followed_tenders_kind_check
  check (kind in ('watchlist', 'favourite'));
